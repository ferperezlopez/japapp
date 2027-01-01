// Tipos de la base de datos, escritos a mano para reflejar
// supabase/migrations/0001_init.sql. Una vez creado el proyecto de Supabase,
// se pueden regenerar automáticamente con:
//   npx supabase gen types typescript --project-id <id> > src/lib/supabase/database.types.ts

// Para las columnas jsonb (hoy solo arcade_scores.replay).
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Views: Record<string, never>;
    Functions: {
      arcade_leaderboard: {
        Args: { p_game: string; p_period?: string };
        Returns: {
          pos: number;
          user_id: string;
          name: string | null;
          avatar_url: string | null;
          score: number;
          achieved_at: string;
        }[];
      };
      // Migración 0053: las tres devuelven 0 filas a quien no es admin.
      poll_results: {
        Args: { p_poll: string };
        Returns: { category_id: string; nominee_id: string; votes: number }[];
      };
      poll_comments: {
        Args: { p_poll: string };
        Returns: { category_id: string; nominee_id: string; comment: string }[];
      };
      // Migración 0056: al grupo le responde solo con los ganadores publicados.
      poll_winners: {
        Args: { p_poll: string };
        Returns: { category_id: string; nominee_id: string; engraving: string | null }[];
      };
      poll_participation: {
        Args: { p_poll: string };
        Returns: { voter_id: string; votes: number }[];
      };
      find_similar_profile_names: {
        Args: { candidate_name: string };
        Returns: { name: string }[];
      };
      get_push_subscriptions_for_users: {
        Args: { p_user_ids: string[] };
        Returns: { user_id: string; endpoint: string; p256dh: string; auth: string }[];
      };
      prune_push_subscription: {
        Args: { p_endpoint: string };
        Returns: void;
      };
      get_push_subscriber_ids: {
        Args: Record<string, never>;
        Returns: { user_id: string }[];
      };
      // Migración 0044: 'open' | 'closed' | 'settled' + si quien consulta es admin.
      event_lock_state: {
        Args: { p_event_id: string };
        Returns: { state: string; is_admin: boolean }[];
      };
      update_expense: {
        Args: {
          p_expense_id: string;
          p_description: string;
          p_item_id: string | null;
          p_amount: number;
          p_paid_by: string;
          p_expense_date: string | null;
          p_shares: { user_id: string; share_amount: number }[];
        };
        Returns: undefined;
      };
      // Migración 0050: edita una sede y, si cambia el nombre, lo propaga a events.location.
      update_venue: {
        Args: {
          p_venue_id: string;
          p_name: string;
          p_address: string | null;
          p_host_user_id: string | null;
          p_lat: number | null;
          p_lng: number | null;
        };
        Returns: undefined;
      };
      // Migración 0050: completa la ubicación de una sede que no la tiene (nunca pisa).
      set_venue_coordinates: {
        Args: { p_venue_id: string; p_lat: number; p_lng: number };
        Returns: undefined;
      };
    };
    Tables: {
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          endpoint?: string;
          p256dh?: string;
          auth?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      balance_reminders_sent: {
        Row: {
          event_id: string;
          user_id: string;
          sent_at: string;
        };
        Insert: {
          event_id: string;
          user_id: string;
          sent_at?: string;
        };
        Update: {
          event_id?: string;
          user_id?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          email: string;
          name: string | null;
          avatar_url: string | null;
          created_at: string;
          alias: string | null;
          is_admin: boolean;
        };
        Insert: {
          id: string;
          email: string;
          name?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          alias?: string | null;
          is_admin?: boolean;
        };
        Update: {
          id?: string;
          email?: string;
          name?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          alias?: string | null;
          is_admin?: boolean;
        };
        Relationships: [];
      };
      groups: {
        Row: {
          id: string;
          name: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          created_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          created_by?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "groups_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      group_members: {
        Row: {
          group_id: string;
          user_id: string;
          joined_at: string;
        };
        Insert: {
          group_id: string;
          user_id: string;
          joined_at?: string;
        };
        Update: {
          group_id?: string;
          user_id?: string;
          joined_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      expenses: {
        Row: {
          id: string;
          group_id: string;
          description: string;
          item_id: string | null;
          icon: string | null;
          amount: number;
          paid_by: string;
          expense_date: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          group_id: string;
          description: string;
          item_id?: string | null;
          icon?: string | null;
          amount: number;
          paid_by: string;
          expense_date?: string;
          created_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          group_id?: string;
          description?: string;
          item_id?: string | null;
          icon?: string | null;
          amount?: number;
          paid_by?: string;
          expense_date?: string;
          created_by?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expenses_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_paid_by_fkey";
            columns: ["paid_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "insumo_items";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_shares: {
        Row: {
          expense_id: string;
          user_id: string;
          share_amount: number;
        };
        Insert: {
          expense_id: string;
          user_id: string;
          share_amount: number;
        };
        Update: {
          expense_id?: string;
          user_id?: string;
          share_amount?: number;
        };
        Relationships: [
          {
            foreignKeyName: "expense_shares_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expenses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_shares_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      debt_payments: {
        Row: {
          id: string;
          group_id: string;
          from_user_id: string;
          to_user_id: string;
          amount: number;
          reported_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          group_id: string;
          from_user_id: string;
          to_user_id: string;
          amount: number;
          reported_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          group_id?: string;
          from_user_id?: string;
          to_user_id?: string;
          amount?: number;
          reported_by?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "debt_payments_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "debt_payments_from_user_id_fkey";
            columns: ["from_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "debt_payments_to_user_id_fkey";
            columns: ["to_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "debt_payments_reported_by_fkey";
            columns: ["reported_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      events: {
        Row: {
          id: string;
          name: string;
          event_date: string;
          location: string | null;
          description: string | null;
          group_id: string | null;
          created_by: string;
          created_at: string;
          has_futbol: boolean;
          futbol_quorum_notified: boolean;
          juntada_quorum_notified: boolean;
          menu: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          event_date: string;
          location?: string | null;
          description?: string | null;
          group_id?: string | null;
          created_by: string;
          created_at?: string;
          has_futbol?: boolean;
          futbol_quorum_notified?: boolean;
          juntada_quorum_notified?: boolean;
          menu?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          event_date?: string;
          location?: string | null;
          description?: string | null;
          group_id?: string | null;
          created_by?: string;
          created_at?: string;
          has_futbol?: boolean;
          futbol_quorum_notified?: boolean;
          juntada_quorum_notified?: boolean;
          menu?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "events_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      event_rsvps: {
        Row: {
          event_id: string;
          user_id: string;
          status: "yes" | "no" | "maybe";
          responded_at: string;
          kind: "juntada" | "futbol";
        };
        Insert: {
          event_id: string;
          user_id: string;
          status: "yes" | "no" | "maybe";
          responded_at?: string;
          kind?: "juntada" | "futbol";
        };
        Update: {
          event_id?: string;
          user_id?: string;
          status?: "yes" | "no" | "maybe";
          responded_at?: string;
          kind?: "juntada" | "futbol";
        };
        Relationships: [
          {
            foreignKeyName: "event_rsvps_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_rsvps_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      venues: {
        Row: {
          id: string;
          name: string;
          created_by: string;
          created_at: string;
          host_user_id: string | null;
          address: string | null;
          // Migración 0050: la ubicación sacada del link de la sede (los dos o ninguno).
          lat: number | null;
          lng: number | null;
        };
        Insert: {
          id?: string;
          name: string;
          created_by: string;
          created_at?: string;
          host_user_id?: string | null;
          address?: string | null;
          lat?: number | null;
          lng?: number | null;
        };
        // Sin UPDATE directo desde la 0050: una sede se edita con update_venue.
        Update: {
          id?: string;
          name?: string;
          created_by?: string;
          created_at?: string;
          host_user_id?: string | null;
          address?: string | null;
          lat?: number | null;
          lng?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "venues_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "venues_host_user_id_fkey";
            columns: ["host_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      guests: {
        Row: {
          id: string;
          name: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          created_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          created_by?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guests_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      event_guests: {
        Row: {
          id: string;
          event_id: string;
          guest_id: string;
          kind: "juntada" | "futbol";
          added_by: string;
          brought_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          guest_id: string;
          kind?: "juntada" | "futbol";
          added_by: string;
          brought_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          guest_id?: string;
          kind?: "juntada" | "futbol";
          added_by?: string;
          brought_by?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_guests_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_guests_guest_id_fkey";
            columns: ["guest_id"];
            isOneToOne: false;
            referencedRelation: "guests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_guests_added_by_fkey";
            columns: ["added_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_guests_brought_by_fkey";
            columns: ["brought_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      insumo_items: {
        Row: {
          id: string;
          name: string;
          icon: string | null;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          icon?: string | null;
          created_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          icon?: string | null;
          created_by?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "insumo_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      event_tasks: {
        Row: {
          id: string;
          event_id: string;
          task_type:
            | "compra_insumos"
            | "coccion"
            | "lavado_platos"
            | "orden_sede"
            | "reserva_cancha";
          assigned_to: string;
          item_id: string | null;
          quantity: string | null;
          updated_by: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          task_type:
            | "compra_insumos"
            | "coccion"
            | "lavado_platos"
            | "orden_sede"
            | "reserva_cancha";
          assigned_to: string;
          item_id?: string | null;
          quantity?: string | null;
          updated_by: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          task_type?:
            | "compra_insumos"
            | "coccion"
            | "lavado_platos"
            | "orden_sede"
            | "reserva_cancha";
          assigned_to?: string;
          item_id?: string | null;
          quantity?: string | null;
          updated_by?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_tasks_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_tasks_assigned_to_fkey";
            columns: ["assigned_to"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_tasks_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "insumo_items";
            referencedColumns: ["id"];
          },
        ];
      };
      event_weather: {
        Row: {
          event_id: string;
          forecast_for: string;
          temperature_c: number | null;
          precipitation_probability: number | null;
          precipitation_mm: number | null;
          wind_kmh: number | null;
          weather_code: number | null;
          fetched_at: string;
          // Migración 0050: con qué ubicación se pidió (nulos en lo anterior: era Buenos Aires).
          lat: number | null;
          lng: number | null;
        };
        Insert: {
          event_id: string;
          forecast_for: string;
          temperature_c?: number | null;
          precipitation_probability?: number | null;
          precipitation_mm?: number | null;
          wind_kmh?: number | null;
          weather_code?: number | null;
          fetched_at?: string;
          lat?: number | null;
          lng?: number | null;
        };
        Update: {
          event_id?: string;
          forecast_for?: string;
          temperature_c?: number | null;
          precipitation_probability?: number | null;
          precipitation_mm?: number | null;
          wind_kmh?: number | null;
          weather_code?: number | null;
          fetched_at?: string;
          lat?: number | null;
          lng?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "event_weather_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: true;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
        ];
      };
      event_drinks: {
        Row: {
          event_id: string;
          drink: "vino" | "cerveza" | "gaseosa";
          bought: number | null;
          consumed: number | null;
          updated_by: string;
          updated_at: string;
        };
        Insert: {
          event_id: string;
          drink: "vino" | "cerveza" | "gaseosa";
          bought?: number | null;
          consumed?: number | null;
          updated_by: string;
          updated_at?: string;
        };
        Update: {
          event_id?: string;
          drink?: "vino" | "cerveza" | "gaseosa";
          bought?: number | null;
          consumed?: number | null;
          updated_by?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_drinks_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_drinks_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      futbol_stats: {
        Row: {
          event_id: string;
          resultado: string | null;
          mvp_user_id: string | null;
          goleador_user_id: string | null;
          mvp_event_guest_id: string | null;
          goleador_event_guest_id: string | null;
          updated_by: string;
          updated_at: string;
        };
        Insert: {
          event_id: string;
          resultado?: string | null;
          mvp_user_id?: string | null;
          goleador_user_id?: string | null;
          mvp_event_guest_id?: string | null;
          goleador_event_guest_id?: string | null;
          updated_by: string;
          updated_at?: string;
        };
        Update: {
          event_id?: string;
          resultado?: string | null;
          mvp_user_id?: string | null;
          goleador_user_id?: string | null;
          mvp_event_guest_id?: string | null;
          goleador_event_guest_id?: string | null;
          updated_by?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "futbol_stats_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: true;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "futbol_stats_mvp_user_id_fkey";
            columns: ["mvp_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "futbol_stats_goleador_user_id_fkey";
            columns: ["goleador_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "futbol_stats_mvp_event_guest_id_fkey";
            columns: ["mvp_event_guest_id"];
            isOneToOne: false;
            referencedRelation: "event_guests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "futbol_stats_goleador_event_guest_id_fkey";
            columns: ["goleador_event_guest_id"];
            isOneToOne: false;
            referencedRelation: "event_guests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "futbol_stats_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      futbol_teams: {
        Row: {
          id: string;
          event_id: string;
          user_id: string | null;
          event_guest_id: string | null;
          team: number;
          position: "gk" | "def" | "fwd";
          updated_by: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          user_id?: string | null;
          event_guest_id?: string | null;
          team: number;
          position?: "gk" | "def" | "fwd";
          updated_by: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          user_id?: string | null;
          event_guest_id?: string | null;
          team?: number;
          position?: "gk" | "def" | "fwd";
          updated_by?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "futbol_teams_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "futbol_teams_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "futbol_teams_event_guest_id_fkey";
            columns: ["event_guest_id"];
            isOneToOne: false;
            referencedRelation: "event_guests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "futbol_teams_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_sends: {
        Row: {
          id: string;
          kind:
            | "evento_nuevo"
            | "quorum_futbol"
            | "quorum_juntada"
            | "equipos_armados"
            | "equipos_modificados"
            | "gasto_nuevo"
            | "tarea_asignada"
            | "saldo_pendiente"
            | "comunicacion_manual";
          sent_by: string | null;
          title: string;
          body: string;
          url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          kind:
            | "evento_nuevo"
            | "quorum_futbol"
            | "quorum_juntada"
            | "equipos_armados"
            | "equipos_modificados"
            | "gasto_nuevo"
            | "tarea_asignada"
            | "saldo_pendiente"
            | "comunicacion_manual";
          sent_by?: string | null;
          title: string;
          body: string;
          url?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          kind?:
            | "evento_nuevo"
            | "quorum_futbol"
            | "quorum_juntada"
            | "equipos_armados"
            | "equipos_modificados"
            | "gasto_nuevo"
            | "tarea_asignada"
            | "saldo_pendiente"
            | "comunicacion_manual";
          sent_by?: string | null;
          title?: string;
          body?: string;
          url?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_sends_sent_by_fkey";
            columns: ["sent_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_recipients: {
        Row: {
          id: string;
          send_id: string;
          user_id: string;
          read_at: string | null;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          send_id: string;
          user_id: string;
          read_at?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          id?: string;
          send_id?: string;
          user_id?: string;
          read_at?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "notification_recipients_send_id_fkey";
            columns: ["send_id"];
            isOneToOne: false;
            referencedRelation: "notification_sends";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notification_recipients_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      event_media: {
        Row: {
          id: string;
          event_id: string;
          uploaded_by: string;
          storage_path: string;
          created_at: string;
          legacy: boolean;
          google_media_item_id: string | null;
          taken_at: string | null;
          width: number | null;
          height: number | null;
          original_staging_path: string | null;
          media_type: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          uploaded_by: string;
          storage_path: string;
          created_at?: string;
          legacy?: boolean;
          google_media_item_id?: string | null;
          taken_at?: string | null;
          width?: number | null;
          height?: number | null;
          original_staging_path?: string | null;
          media_type?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          uploaded_by?: string;
          storage_path?: string;
          created_at?: string;
          legacy?: boolean;
          google_media_item_id?: string | null;
          taken_at?: string | null;
          width?: number | null;
          height?: number | null;
          original_staging_path?: string | null;
          media_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_media_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_media_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      arcade_scores: {
        Row: {
          id: string;
          game_id: string;
          user_id: string;
          score: number;
          duration_ms: number;
          ticks: number;
          config_version: number;
          client_run_id: string;
          replay: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          game_id: string;
          user_id: string;
          score: number;
          duration_ms: number;
          ticks: number;
          config_version: number;
          client_run_id: string;
          replay: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          game_id?: string;
          user_id?: string;
          score?: number;
          duration_ms?: number;
          ticks?: number;
          config_version?: number;
          client_run_id?: string;
          replay?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "arcade_scores_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      polls: {
        Row: {
          id: string;
          title: string;
          description: string | null;
          status: "draft" | "open" | "closed" | "awarded";
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          description?: string | null;
          status?: "draft" | "open" | "closed" | "awarded";
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          description?: string | null;
          status?: "draft" | "open" | "closed" | "awarded";
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "polls_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      poll_categories: {
        Row: {
          id: string;
          poll_id: string;
          emoji: string | null;
          name: string;
          description: string | null;
          comment_label: string | null;
          position: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          poll_id: string;
          emoji?: string | null;
          name: string;
          description?: string | null;
          comment_label?: string | null;
          position?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          poll_id?: string;
          emoji?: string | null;
          name?: string;
          description?: string | null;
          comment_label?: string | null;
          position?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "poll_categories_poll_id_fkey";
            columns: ["poll_id"];
            isOneToOne: false;
            referencedRelation: "polls";
            referencedColumns: ["id"];
          },
        ];
      };
      poll_votes: {
        Row: {
          category_id: string;
          voter_id: string;
          nominee_id: string;
          comment: string | null;
          updated_at: string;
        };
        Insert: {
          category_id: string;
          voter_id: string;
          nominee_id: string;
          comment?: string | null;
          updated_at?: string;
        };
        Update: {
          category_id?: string;
          voter_id?: string;
          nominee_id?: string;
          comment?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "poll_votes_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "poll_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "poll_votes_voter_id_fkey";
            columns: ["voter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "poll_votes_nominee_id_fkey";
            columns: ["nominee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      poll_engravings: {
        Row: {
          category_id: string;
          nominee_id: string;
          comment: string;
        };
        Insert: {
          category_id: string;
          nominee_id: string;
          comment: string;
        };
        Update: {
          category_id?: string;
          nominee_id?: string;
          comment?: string;
        };
        Relationships: [
          {
            foreignKeyName: "poll_engravings_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "poll_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "poll_engravings_nominee_id_fkey";
            columns: ["nominee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
  };
}
