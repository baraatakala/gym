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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      body_weight: {
        Row: {
          created_at: string
          id: number
          is_demo: boolean
          measured_at: string
          notes: string | null
          weight_kg: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          is_demo?: boolean
          measured_at?: string
          notes?: string | null
          weight_kg: number
        }
        Update: {
          created_at?: string
          id?: number
          is_demo?: boolean
          measured_at?: string
          notes?: string | null
          weight_kg?: number
        }
        Relationships: []
      }
      exercises: {
        Row: {
          created_at: string
          equipment: string | null
          id: number
          is_active: boolean
          is_bodyweight: boolean
          kind: string
          name: string
          notes: string | null
          primary_muscle: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          equipment?: string | null
          id?: number
          is_active?: boolean
          is_bodyweight?: boolean
          kind?: string
          name: string
          notes?: string | null
          primary_muscle: string
        }
        Update: {
          created_at?: string
          equipment?: string | null
          id?: number
          is_active?: boolean
          is_bodyweight?: boolean
          kind?: string
          name?: string
          notes?: string | null
          primary_muscle?: string
        }
        Relationships: []
      }
      tracker_settings: {
        Row: {
          id: boolean
          inactivity_timeout_minutes: number
          max_pause_minutes: number
          max_session_minutes: number
          time_format: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          inactivity_timeout_minutes?: number
          max_pause_minutes?: number
          max_session_minutes?: number
          time_format?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          id?: boolean
          inactivity_timeout_minutes?: number
          max_pause_minutes?: number
          max_session_minutes?: number
          time_format?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      workout_exercises: {
        Row: {
          created_at: string
          exercise_id: number
          id: number
          notes: string | null
          planned_sets: number
          position: number
          session_id: number
          status: string
          target_duration_seconds: number | null
          target_incline_percent: number | null
          target_speed_kmh: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_id: number
          id?: number
          notes?: string | null
          planned_sets: number
          position: number
          session_id: number
          status?: string
          target_duration_seconds?: number | null
          target_incline_percent?: number | null
          target_speed_kmh?: number | null
        }
        Update: {
          created_at?: string
          exercise_id?: number
          id?: number
          notes?: string | null
          planned_sets?: number
          position?: number
          session_id?: number
          status?: string
          target_duration_seconds?: number | null
          target_incline_percent?: number | null
          target_speed_kmh?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercise_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_session_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_plan_exercises: {
        Row: {
          created_at: string
          exercise_id: number
          id: number
          notes: string | null
          planned_sets: number
          position: number
          target_duration_seconds: number | null
          target_incline_percent: number | null
          target_speed_kmh: number | null
          workout_plan_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_id: number
          id?: number
          notes?: string | null
          planned_sets?: number
          position: number
          target_duration_seconds?: number | null
          target_incline_percent?: number | null
          target_speed_kmh?: number | null
          workout_plan_id: number
        }
        Update: {
          created_at?: string
          exercise_id?: number
          id?: number
          notes?: string | null
          planned_sets?: number
          position?: number
          target_duration_seconds?: number | null
          target_incline_percent?: number | null
          target_speed_kmh?: number | null
          workout_plan_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_plan_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercise_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_plan_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_plan_exercises_workout_plan_id_fkey"
            columns: ["workout_plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plan_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_plan_exercises_workout_plan_id_fkey"
            columns: ["workout_plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_plans: {
        Row: {
          created_at: string
          id: number
          is_active: boolean
          name: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          is_active?: boolean
          name: string
          notes?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          is_active?: boolean
          name?: string
          notes?: string | null
        }
        Relationships: []
      }
      workout_sessions: {
        Row: {
          accumulated_pause_seconds: number
          created_at: string
          ended_at: string | null
          id: number
          is_demo: boolean
          last_activity_at: string
          logged_afterwards: boolean
          notes: string | null
          paused_at: string | null
          started_at: string
          status: string
          title: string
          workout_plan_id: number | null
        }
        ComputedFields: never
        Insert: {
          accumulated_pause_seconds?: number
          created_at?: string
          ended_at?: string | null
          id?: number
          is_demo?: boolean
          last_activity_at?: string
          logged_afterwards?: boolean
          notes?: string | null
          paused_at?: string | null
          started_at?: string
          status?: string
          title?: string
          workout_plan_id?: number | null
        }
        Update: {
          accumulated_pause_seconds?: number
          created_at?: string
          ended_at?: string | null
          id?: number
          is_demo?: boolean
          last_activity_at?: string
          logged_afterwards?: boolean
          notes?: string | null
          paused_at?: string | null
          started_at?: string
          status?: string
          title?: string
          workout_plan_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_sessions_workout_plan_id_fkey"
            columns: ["workout_plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plan_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sessions_workout_plan_id_fkey"
            columns: ["workout_plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_sets: {
        Row: {
          created_at: string
          distance_km: number | null
          duration_seconds: number | null
          id: number
          incline_percent: number | null
          notes: string | null
          performed_at: string | null
          reps: number | null
          set_number: number
          speed_kmh: number | null
          status: string
          weight_kg: number | null
          workout_exercise_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          distance_km?: number | null
          duration_seconds?: number | null
          id?: number
          incline_percent?: number | null
          notes?: string | null
          performed_at?: string | null
          reps?: number | null
          set_number: number
          speed_kmh?: number | null
          status?: string
          weight_kg?: number | null
          workout_exercise_id: number
        }
        Update: {
          created_at?: string
          distance_km?: number | null
          duration_seconds?: number | null
          id?: number
          incline_percent?: number | null
          notes?: string | null
          performed_at?: string | null
          reps?: number | null
          set_number?: number
          speed_kmh?: number | null
          status?: string
          weight_kg?: number | null
          workout_exercise_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_sets_workout_exercise_id_fkey"
            columns: ["workout_exercise_id"]
            isOneToOne: false
            referencedRelation: "workout_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      exercise_catalog: {
        Row: {
          created_at: string | null
          equipment: string | null
          history_count: number | null
          id: number | null
          is_active: boolean | null
          is_bodyweight: boolean | null
          kind: string | null
          last_performed_at: string | null
          name: string | null
          notes: string | null
          plan_count: number | null
          primary_muscle: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          equipment?: string | null
          history_count?: never
          id?: number | null
          is_active?: boolean | null
          is_bodyweight?: boolean | null
          kind?: string | null
          last_performed_at?: never
          name?: string | null
          notes?: string | null
          plan_count?: never
          primary_muscle?: string | null
        }
        Update: {
          created_at?: string | null
          equipment?: string | null
          history_count?: never
          id?: number | null
          is_active?: boolean | null
          is_bodyweight?: boolean | null
          kind?: string | null
          last_performed_at?: never
          name?: string | null
          notes?: string | null
          plan_count?: never
          primary_muscle?: string | null
        }
        Relationships: []
      }
      workout_plan_overview: {
        Row: {
          cardio_count: number | null
          created_at: string | null
          exercise_count: number | null
          has_history: boolean | null
          id: number | null
          is_active: boolean | null
          last_started_at: string | null
          name: string | null
          notes: string | null
          planned_cardio_seconds: number | null
          planned_set_count: number | null
          session_count: number | null
        }
        ComputedFields: never
        Insert: {
          cardio_count?: never
          created_at?: string | null
          exercise_count?: never
          has_history?: never
          id?: number | null
          is_active?: boolean | null
          last_started_at?: never
          name?: string | null
          notes?: string | null
          planned_cardio_seconds?: never
          planned_set_count?: never
          session_count?: never
        }
        Update: {
          cardio_count?: never
          created_at?: string | null
          exercise_count?: never
          has_history?: never
          id?: number | null
          is_active?: boolean | null
          last_started_at?: never
          name?: string | null
          notes?: string | null
          planned_cardio_seconds?: never
          planned_set_count?: never
          session_count?: never
        }
        Relationships: []
      }
      workout_session_overview: {
        Row: {
          accumulated_pause_seconds: number | null
          active_seconds: number | null
          completed_cardio: number | null
          completed_exercises: number | null
          completed_sets: number | null
          distance_km: number | null
          ended_at: string | null
          exercise_count: number | null
          expires_at: string | null
          expiry_reason: string | null
          id: number | null
          is_demo: boolean | null
          last_activity_at: string | null
          logged_afterwards: boolean | null
          notes: string | null
          paused_at: string | null
          remaining_cardio: number | null
          remaining_sets: number | null
          server_now: string | null
          skipped_cardio: number | null
          skipped_exercises: number | null
          skipped_sets: number | null
          started_at: string | null
          started_on: string | null
          status: string | null
          timed_seconds: number | null
          title: string | null
          total_reps: number | null
          volume_kg: number | null
          workout_plan_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "workout_sessions_workout_plan_id_fkey"
            columns: ["workout_plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plan_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sessions_workout_plan_id_fkey"
            columns: ["workout_plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_set_log: {
        Row: {
          distance_km: number | null
          duration_seconds: number | null
          entered_speed_kmh: number | null
          equipment: string | null
          estimated_1rm_kg: number | null
          exercise_id: number | null
          exercise_kind: string | null
          exercise_name: string | null
          exercise_position: number | null
          exercise_status: string | null
          incline_percent: number | null
          is_bodyweight: boolean | null
          is_demo: boolean | null
          notes: string | null
          performed_at: string | null
          primary_muscle: string | null
          reps: number | null
          session_date: string | null
          session_id: number | null
          session_started_at: string | null
          session_status: string | null
          session_title: string | null
          set_id: number | null
          set_number: number | null
          speed_kmh: number | null
          status: string | null
          volume_kg: number | null
          weight_kg: number | null
          workout_exercise_id: number | null
          workout_plan_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "workout_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercise_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_session_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sessions_workout_plan_id_fkey"
            columns: ["workout_plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plan_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sessions_workout_plan_id_fkey"
            columns: ["workout_plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sets_workout_exercise_id_fkey"
            columns: ["workout_exercise_id"]
            isOneToOne: false
            referencedRelation: "workout_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_exercise_to_workout: {
        Args: {
          p_exercise_id: number
          p_planned_sets?: number
          p_session_id: number
        }
        Returns: number
      }
      cancel_workout_session: {
        Args: { p_session_id: number }
        Returns: undefined
      }
      complete_workout_session: {
        Args: { p_session_id: number; p_skip_remaining?: boolean }
        Returns: undefined
      }
      expire_stale_workout_sessions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      is_tracker_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      log_past_workout: {
        Args: {
          p_ended_at: string
          p_exercises: Json
          p_notes: string
          p_plan_id: number
          p_started_at: string
          p_title: string
        }
        Returns: number
      }
      pause_workout_session: {
        Args: { p_session_id: number }
        Returns: undefined
      }
      resume_workout_session: {
        Args: { p_session_id: number }
        Returns: undefined
      }
      save_workout_plan: {
        Args: {
          p_exercises: Json
          p_name: string
          p_notes: string
          p_plan_id: number
        }
        Returns: number
      }
      start_empty_workout: { Args: { p_title?: string }; Returns: number }
      start_workout_from_plan: {
        Args: { p_workout_plan_id: number }
        Returns: number
      }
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
