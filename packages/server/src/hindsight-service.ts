/**
 * Hindsight Memory Client Integration (Vectorize)
 * For non-sensitive items only: local terms, village names, and language preferences.
 * Strict Safety Invariant: Local store is authoritative. Patient names and clinical details
 * are NEVER sent to Hindsight.
 */

export interface HindsightSuggestion {
  id: string;
  kind: 'term' | 'place' | 'preference';
  text: string;
  source: 'hindsight-suggestion';
}

export class HindsightService {
  private baseUrl?: string;
  private apiKey?: string;

  constructor(baseUrl?: string, apiKey?: string) {
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
  }

  public isConfigured(): boolean {
    return Boolean(this.baseUrl);
  }

  public async fetchSuggestions(): Promise<{ suggestions: HindsightSuggestion[]; connected: boolean; statusMessage: string }> {
    if (!this.baseUrl) {
      return {
        suggestions: [
          { id: 'sug_local_1', kind: 'place', text: 'Kalyanpur Sub-centre', source: 'hindsight-suggestion' },
          { id: 'sug_local_2', kind: 'term', text: 'Kishori Diwas', source: 'hindsight-suggestion' },
          { id: 'sug_local_3', kind: 'term', text: 'VHND (Village Health Nutrition Day)', source: 'hindsight-suggestion' }
        ],
        connected: false,
        statusMessage: 'Hindsight unreachable or not configured. Using authoritative local memory.'
      };
    }

    try {
      const res = await fetch(`${this.baseUrl}/api/v1/memories/suggestions`, {
        headers: this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {}
      });

      if (!res.ok) {
        throw new Error(`Hindsight responded with HTTP ${res.status}`);
      }

      const data = await res.json() as any;
      return {
        suggestions: data.suggestions || [],
        connected: true,
        statusMessage: 'Connected to Vectorize Hindsight memory engine.'
      };
    } catch {
      return {
        suggestions: [
          { id: 'sug_local_1', kind: 'place', text: 'Kalyanpur Sub-centre', source: 'hindsight-suggestion' },
          { id: 'sug_local_2', kind: 'term', text: 'Kishori Diwas', source: 'hindsight-suggestion' }
        ],
        connected: false,
        statusMessage: 'Hindsight unreachable. Fallback to authoritative local memory.'
      };
    }
  }

  public async syncApprovedTerm(term: string, kind: string): Promise<boolean> {
    if (!this.baseUrl) return false;

    try {
      const res = await fetch(`${this.baseUrl}/api/v1/memories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {})
        },
        body: JSON.stringify({ kind, text: term, scope: 'non-sensitive' })
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
