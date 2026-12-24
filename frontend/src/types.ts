export interface Profile { id: string; name: string; role: string; description: string; personality: string; status: string; last_action?: string; background?: string; skills?: string[]; goal?: string }
export interface WorldAgent { x: number; y: number; activity: string; location: string; site: string | null; path: number[][]; partner: string | null; task?: string | null }
export interface Message { id: number; agent_id: string; agent_name: string; recipient_id: string | null; reply_to_id?: number | null; source: string; content: string; created_at: string }
export interface Note { id: number; agent_id: string; title: string; content: string; created_at: string }
export interface EventRecord { id: number; agent_id: string; agent_name?:string; event_type: string; detail: string; created_at: string }
export interface BudgetLimits { max_cycles:number; max_actions:number; max_actions_per_cycle:number; max_tokens:number; max_cost_usd:number; input_usd_per_million:number; output_usd_per_million:number }
export interface Budget { limits:BudgetLimits; usage:{cycles:number; actions:number; input_tokens:number; output_tokens:number; cost_usd:number; stop_reason:string} }
export interface Snapshot {
  type: 'snapshot'; running: boolean; objective: string; mode: string; profiles: Profile[];
  memory_revision?: string;
  task_revision?: string; budget?:Budget;
  experiment_revision?: string; experiment_active?:boolean;
  world: { agents: Record<string, WorldAgent>; speed: number; day: number; time: string };
  messages: Message[]; notes: Note[]; events: EventRecord[];
}
