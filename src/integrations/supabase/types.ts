export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      asset_library: {
        Row: {
          category: string
          content_type: string
          created_at: string
          file_name: string
          file_path: string
          id: string
          size_bytes: number
          title: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          content_type: string
          created_at?: string
          file_name: string
          file_path: string
          id?: string
          size_bytes?: number
          title: string
          uploaded_by: string
        }
        Update: {
          category?: string
          content_type?: string
          created_at?: string
          file_name?: string
          file_path?: string
          id?: string
          size_bytes?: number
          title?: string
          uploaded_by?: string
        }
        Relationships: []
      }
      photo_library: {
        Row: {
          category: string
          created_at: string
          description: string
          file_name: string
          file_path: string
          height: number
          id: string
          tags: string[]
          uploaded_by: string
          width: number
        }
        Insert: {
          category?: string
          created_at?: string
          description?: string
          file_name: string
          file_path: string
          height?: number
          id?: string
          tags?: string[]
          uploaded_by: string
          width?: number
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          file_name?: string
          file_path?: string
          height?: number
          id?: string
          tags?: string[]
          uploaded_by?: string
          width?: number
        }
        Relationships: []
      }
      design_messages: {
        Row: {
          adjustments: NonNullable<Json>
          content: string
          created_at: string
          design_id: string
          id: string
          role: string
          user_id: string
          version_number: number | null
        }
        ComputedFields: never
        Insert: {
          adjustments?: NonNullable<Json>
          content: string
          created_at?: string
          design_id: string
          id?: string
          role: string
          user_id: string
          version_number?: number | null
        }
        Update: {
          adjustments?: NonNullable<Json>
          content?: string
          created_at?: string
          design_id?: string
          id?: string
          role?: string
          user_id?: string
          version_number?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "design_messages_design_id_fkey"
            columns: ["design_id"]
            isOneToOne: false
            referencedRelation: "designs"
            referencedColumns: ["id"]
          },
        ]
      }
      design_versions: {
        Row: {
          checks: NonNullable<Json>
          created_at: string
          design_id: string
          id: string
          image_path: string
          user_id: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          checks?: NonNullable<Json>
          created_at?: string
          design_id: string
          id?: string
          image_path: string
          user_id: string
          version_number: number
        }
        Update: {
          checks?: NonNullable<Json>
          created_at?: string
          design_id?: string
          id?: string
          image_path?: string
          user_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "design_versions_design_id_fkey"
            columns: ["design_id"]
            isOneToOne: false
            referencedRelation: "designs"
            referencedColumns: ["id"]
          },
        ]
      }
      designs: {
        Row: {
          created_at: string
          flagged: boolean
          id: string
          sent_at: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          flagged?: boolean
          id?: string
          sent_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          flagged?: boolean
          id?: string
          sent_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      marketing_audit_events: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          notes: string
          submission_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          notes?: string
          submission_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          notes?: string
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_audit_events_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "marketing_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_submissions: {
        Row: {
          approved_at: string | null
          change_categories: string[]
          checks: NonNullable<Json>
          delete_at: string | null
          design_id: string
          id: string
          manager_seen_at: string | null
          needed_by: string
          notes: string
          png_path: string
          psd_path: string | null
          sender_email: string
          sender_name: string
          status: string
          submitted_at: string
          submitted_by: string
          title: string
          updated_at: string
          uses: string
          version_id: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          change_categories?: string[]
          checks?: NonNullable<Json>
          delete_at?: string | null
          design_id: string
          id?: string
          manager_seen_at?: string | null
          needed_by?: string
          notes?: string
          png_path: string
          psd_path?: string | null
          sender_email: string
          sender_name?: string
          status?: string
          submitted_at?: string
          submitted_by: string
          title: string
          updated_at?: string
          uses?: string
          version_id: string
          version_number: number
        }
        Update: {
          approved_at?: string | null
          change_categories?: string[]
          checks?: NonNullable<Json>
          delete_at?: string | null
          design_id?: string
          id?: string
          manager_seen_at?: string | null
          needed_by?: string
          notes?: string
          png_path?: string
          psd_path?: string | null
          sender_email?: string
          sender_name?: string
          status?: string
          submitted_at?: string
          submitted_by?: string
          title?: string
          updated_at?: string
          uses?: string
          version_id?: string
          version_number?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
